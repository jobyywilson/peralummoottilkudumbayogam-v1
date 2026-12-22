import { Component, OnDestroy, OnInit } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { SafeResourceUrl } from '@angular/platform-browser';
import { NgxGalleryImage } from 'ngx-gallery-9';
import { forkJoin, of, Subject } from 'rxjs';
import { catchError, finalize, map, switchMap, takeUntil, timeout } from 'rxjs/operators';
import { CommonService } from '../service/common.service';
import { CryptoService } from '../service/crypto.service';
import { ImageService } from '../service/image.service';

const PHOTO_URL = 'https://image.peralummoottilkudumbayogam.org/.netlify/images?url=/gallery/';
type PhotoDialog = HTMLDialogElement & { showModal(): void; close(): void };

@Component({
  selector: 'app-member-details',
  templateUrl: './member-details.component.html',
  styleUrls: ['./member-details.component.css']
})
export class MemberDetailsComponent implements OnInit, OnDestroy {
  members: any[] = [];
  directory: any[] = [];
  // A–H are the sakha codes in the existing member IDs, verified against
  // the branch founders (2A–2H) and the family's genealogy.
  readonly sakhas = [
    { code: 'All', name: 'All sakhas' },
    { code: 'A', name: 'Vellikkara' },
    { code: 'B', name: 'Karavadasseril' },
    { code: 'C', name: 'Cheriyaveloor' },
    { code: 'D', name: 'Puthenpura' },
    { code: 'E', name: 'Kunnumpurathu' },
    { code: 'F', name: 'Vazhuvelil' },
    { code: 'G', name: 'Peralummoottil Kudumbam' },
    { code: 'H', name: 'Pynummoottil' }
  ];
  directorySakha = 'All';
  directoryPage = 1;
  readonly directoryPageSize = 12;
  member: any = null;
  officeInfo: any[] = [];
  officePage = 1;
  readonly officePageSize = 5;
  galleryImages: NgxGalleryImage[] = [];
  selectedId: string | null = null;
  loading = false;
  listLoading = false;
  error = '';
  listError = '';
  extrasError = '';
  activePhoto: string | SafeResourceUrl = '';
  popupPhotos: (string | SafeResourceUrl)[] = [];
  activePhotoIndex = 0;
  private destroyed$ = new Subject<void>();

  constructor(private common: CommonService, private crypto: CryptoService,
    private images: ImageService, private route: ActivatedRoute, private router: Router) {}

  ngOnInit(): void {
    this.loadMembers();
    this.route.paramMap.pipe(
      switchMap(params => {
        this.selectedId = params.get('id');
        this.member = null;
        this.officeInfo = [];
        this.officePage = 1;
        this.galleryImages = [];
        this.error = '';
        this.extrasError = '';
        this.loading = !!this.selectedId;
        if (!this.selectedId) return of(null);
        const id = encodeURIComponent(this.selectedId);
        return this.common.doGet(`/.netlify/functions/users/${id}`).pipe(
          map(response => {
            const records = this.crypto.decryptAndParse(response.data);
            const member = records.find((record: any) => record.nodeId === this.selectedId);
            if (!member) {
              this.error = 'Member not found. Please choose another member.';
              this.loading = false;
              return null;
            }
            const name = member.nickname ? `${member.name} (${member.nickname})` : member.name;
            this.member = {
              ...member,
              memberName: member.title ? `${member.title}. ${name}` : name,
              profilePic: this.images.getUserPhotoByUserId(member.nodeId)
            };
            this.loading = false;
            return member;
          }),
          switchMap(member => member ? forkJoin({
            offices: this.loadExtra('officeBearers', id),
            relationships: this.loadExtra('relationship', id),
            photos: this.loadExtra('taggedPhotos', id)
          }) : of(null)),
          catchError(() => {
            this.error = 'Unable to load this member. Please choose another member or reload the page.';
            this.loading = false;
            return of(null);
          })
        );
      }),
      takeUntil(this.destroyed$)
    ).subscribe(details => {
      if (!details || !this.member) return;
      this.officeInfo = details.offices.map((info: any) => ({ key: info.postion, value: info.year }));
      this.member = { ...this.member, spouses: details.relationships
        .filter((info: any) => info.spouse)
        .map((info: any) => ({ key: info.spouse.name, link: info.spouse.nodeId })) };
      this.galleryImages = details.photos.filter((info: any) => info.photos).map((info: any) => ({
        big: PHOTO_URL + info.photos.big_photo_end_url,
        medium: PHOTO_URL + info.photos.medium_photo_end_url,
        small: PHOTO_URL + info.photos.small_photo_end_url + '&h=320&fit=contain'
      }));
    });
  }

  loadMembers(): void {
    this.listLoading = true;
    this.listError = '';
    this.common.doGet('/.netlify/functions/users').pipe(
      timeout(20000),
      map(response => this.crypto.decryptAndParse(response.data)),
      map(records => records.filter((record: any) => record && (record.nodeid || record.nodeId))
        .map((record: any) => {
          const nodeId = record.nodeid || record.nodeId;
          const name = typeof record.name === 'string' && record.name.trim()
            ? record.name.trim() : 'Unnamed member';
          return { nodeId, name, sakhaCode: this.getSakhaCode(nodeId), searchLabel: `${name} ${nodeId}` };
        }).sort((a: any, b: any) => a.name.localeCompare(b.name))),
      takeUntil(this.destroyed$),
      finalize(() => { this.listLoading = false; })
    ).subscribe({
      next: records => {
        this.members = records;
        this.directory = records;
        this.directoryPage = 1;
      },
      error: () => {
        this.listError = 'Unable to load the member list.';
        this.listLoading = false;
      }
    });
  }

  private loadExtra(endpoint: string, id: string) {
    return this.common.doGet(`/.netlify/functions/${endpoint}?memberId=${id}`).pipe(
      map(response => this.crypto.decryptAndParse(response.data) as any[]),
      catchError(() => {
        this.extrasError = 'Some additional details could not be loaded. Reload the page to try again.';
        return of([] as any[]);
      })
    );
  }

  get filteredDirectory(): any[] {
    return this.directorySakha === 'All' ? this.directory
      : this.directory.filter(person => person.sakhaCode === this.directorySakha);
  }

  getSakhaCode(nodeId: string): string {
    return nodeId.trim().match(/^\d+([A-H])(?:-|S\d*$|$)/i)?.[1].toUpperCase() || '';
  }

  sakhaCount(code: string): number {
    return code === 'All' ? this.directory.length
      : this.directory.filter(person => person.sakhaCode === code).length;
  }

  get directoryPageCount(): number {
    return Math.ceil(this.filteredDirectory.length / this.directoryPageSize);
  }

  get visibleDirectory(): any[] {
    const start = (this.directoryPage - 1) * this.directoryPageSize;
    return this.filteredDirectory.slice(start, start + this.directoryPageSize);
  }

  filterDirectory(sakha: string): void {
    this.directorySakha = sakha;
    this.directoryPage = 1;
  }

  changeDirectoryPage(direction: number): void {
    const next = this.directoryPage + direction;
    if (next >= 1 && next <= this.directoryPageCount) this.directoryPage = next;
  }

  openMember(id: string | null): void {
    this.router.navigate(id ? ['/members', id] : ['/members']);
  }

  get officePageCount(): number {
    return Math.ceil(this.officeInfo.length / this.officePageSize);
  }

  get visibleOfficePositions(): any[] {
    const start = (this.officePage - 1) * this.officePageSize;
    return this.officeInfo.slice(start, start + this.officePageSize);
  }

  changeOfficePage(direction: number): void {
    const next = this.officePage + direction;
    if (next >= 1 && next <= this.officePageCount) this.officePage = next;
  }

  onMemberSearch(term: string): void {
    const query = term.trim().toLocaleLowerCase();
    const rank = (member: any) => member.name.toLocaleLowerCase().startsWith(query) ? 0
      : member.nodeId.toLocaleLowerCase().startsWith(query) ? 1 : 2;
    this.members = [...this.members].sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name));
  }

  openPhoto(url: string | SafeResourceUrl | undefined, dialog: HTMLDialogElement): void {
    if (!url) return;
    const gallery = this.galleryImages.map(photo => photo.big)
      .filter((photo): photo is string | SafeResourceUrl => !!photo);
    this.popupPhotos = gallery.includes(url) ? gallery : [url, ...gallery];
    this.activePhotoIndex = this.popupPhotos.indexOf(url);
    this.activePhoto = url;
    (dialog as PhotoDialog).showModal();
  }

  movePhoto(direction: number): void {
    const nextIndex = this.activePhotoIndex + direction;
    if (nextIndex < 0 || nextIndex >= this.popupPhotos.length) return;
    this.activePhotoIndex = nextIndex;
    this.activePhoto = this.popupPhotos[nextIndex];
  }

  onPhotoKeydown(event: KeyboardEvent, dialog?: HTMLDialogElement): void {
    if (dialog && !dialog.hasAttribute('open')) return;
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    this.movePhoto(event.key === 'ArrowLeft' ? -1 : 1);
  }

  closePhoto(dialog: HTMLDialogElement): void {
    (dialog as PhotoDialog).close();
  }

  closePhotoBackdrop(event: MouseEvent, dialog: HTMLDialogElement): void {
    if (event.target !== dialog) return;
    const bounds = dialog.getBoundingClientRect();
    if (event.clientX < bounds.left || event.clientX > bounds.right ||
      event.clientY < bounds.top || event.clientY > bounds.bottom) this.closePhoto(dialog);
  }

  get familyGroups(): { label: string; external?: boolean; people: { id: string; name: string }[] }[] {
    if (!this.member) return [];
    return [
      { label: 'Spouse', people: (this.member.spouses || []).map((person: any) => ({ id: person.link, name: person.key })) },
      { label: 'Parents', external: !!this.member.isSpouse, people: [this.member.parents?.primary, this.member.parents?.secondary]
        .filter(person => person?.name).map(person => ({ id: person.nodeId, name: person.name })) },
      { label: 'Children', people: (this.member.childrens || []).map((person: any) => ({ id: person.nodeId, name: person.name || 'Unnamed member' })) }
    ];
  }

  get hasFamily(): boolean {
    return this.familyGroups.some(group => group.people.length > 0);
  }

  photoFor(id: string): string {
    return this.images.getUserPhotoByUserId(id);
  }

  useDefaultPhoto(event: Event): void {
    const image = event.target as HTMLImageElement;
    image.onerror = null;
    image.src = 'assets/img/user.png';
  }

  formatDate(value: string): string {
    const [year, month, day] = value.split('-').map(Number);
    const months = ['January', 'February', 'March', 'April', 'May', 'June',
      'July', 'August', 'September', 'October', 'November', 'December'];
    return [day || '', months[month - 1] || '', year || ''].filter(Boolean).join(' ');
  }

  ngOnDestroy(): void {
    this.destroyed$.next();
    this.destroyed$.complete();
  }
}
