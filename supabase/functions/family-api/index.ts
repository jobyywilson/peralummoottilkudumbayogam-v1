// Read-only replacement for the public Netlify family data endpoints.
// Use the existing anon role so the database's RLS rules remain in effect.
const origins = new Set([
  'https://peralummoottilkudumbayogam.org',
  'https://www.peralummoottilkudumbayogam.org',
  'https://jobyywilson.github.io',
  'http://localhost:4200',
  'http://localhost:8888',
]);

export function encryptData(data: unknown) {
  const text = JSON.stringify(data).replace(/[\u007f-\uffff]/g, char =>
    '\\u' + char.charCodeAt(0).toString(16).padStart(4, '0'));
  const key = 'hf8685345fhjs9h8'; // Existing browser response format, not an access credential.
  return Array.from(text, (char, i) =>
    String.fromCharCode((char.charCodeAt(0) + key.charCodeAt(i % key.length)) % 256)).join('');
}

export async function handleRequest(req: Request) {
  const origin = req.headers.get('origin');
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
    'Access-Control-Allow-Methods': 'GET, OPTIONS',
    'Vary': 'Origin',
    'Cache-Control': 'no-store',
  };
  if (origin && origins.has(origin)) headers['Access-Control-Allow-Origin'] = origin;
  const reply = (status: number, body: unknown) =>
    new Response(JSON.stringify(body), { status, headers });
  if (origin && !origins.has(origin)) return reply(403, { error: 'Origin not allowed.' });
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers });
  if (req.method !== 'GET') return reply(405, { error: 'Only GET is supported.' });

  const url = new URL(req.url);
  const path = url.pathname.split('/family-api/')[1] || '';
  const [endpoint, encodedNode = '', extra] = path.split('/');
  let nodeId: string;
  try { nodeId = decodeURIComponent(encodedNode) || url.searchParams.get('nodeId') || ''; }
  catch { return reply(400, { error: 'Invalid nodeId.' }); }
  const memberId = url.searchParams.get('memberId') || '';
  const validId = (id: string) => !id || /^[A-Za-z0-9.-]+$/.test(id);
  if (extra || !validId(nodeId) || !validId(memberId)) return reply(400, { error: 'Invalid member identifier.' });

  const query = new URLSearchParams();
  let resource: string;
  if (endpoint === 'users' || endpoint === 'memberUndeployed') {
    const draft = endpoint === 'memberUndeployed';
    resource = draft ? 'member_undeployed' : 'user';
    if (!nodeId && !draft) {
      resource = 'rpc/get_members';
      query.set('familytreecode', 'KPK');
    } else if (nodeId) {
      const relationship = draft ? 'relationship_undeployed' : 'relationship';
      const spouse = /S\d*$/.test(nodeId);
      const childKey = spouse ? 'secondaryParentMemberId' : 'parentNodeId';
      const family = draft ? '' : ',familyName:family_tree!user_family_tree_id_fkey(family_tree_name)';
      query.set('nodeId', 'eq.' + nodeId);
      query.set('select', `*,parents:${relationship}!${resource}_parent_relationship_id_fkey(primary:${relationship}_primary_member_id_fkey(nodeId,name${family}),secondary:${relationship}_secondary_member_id_fkey(nodeId,name${family})),childrens:${resource}!${childKey}(nodeId,name${draft ? '' : ',secondaryParentMemberId,parent_relationship_id'})`);
    }
  } else if (endpoint === 'relationship' || endpoint === 'relationshipUndeployed') {
    if (!memberId) return reply(400, { error: 'memberId is required.' });
    resource = endpoint === 'relationship' ? 'relationship' : 'relationship_undeployed';
    const spouse = /S\d*$/.test(memberId);
    query.set(spouse ? 'secondary_member_id' : 'primary_member_id', 'eq.' + memberId);
    query.set('select', `spouse:${resource}_${spouse ? 'primary' : 'secondary'}_member_id_fkey(nodeId,name)`);
  } else if (endpoint === 'officeBearers') {
    resource = 'office_bearers';
    query.set('order', 'year.desc');
    if (memberId) {
      query.set('officeBearerUserId', 'eq.' + memberId);
      query.set('select', 'postion,year');
    } else query.set('select', '*,user(mobile),year');
  } else if (endpoint === 'taggedPhotos') {
    if (!memberId) return reply(400, { error: 'memberId is required.' });
    resource = 'photo_tag';
    query.set('user_id', 'eq.' + memberId);
    query.set('select', 'photos:photo!public_photo_tag_photo_id_fkey(big_photo_end_url,medium_photo_end_url,small_photo_end_url)');
  } else return reply(404, { error: 'Endpoint not found.' });

  const apiKey = Deno.env.get('SUPABASE_ANON_KEY');
  const baseUrl = Deno.env.get('SUPABASE_URL');
  if (!apiKey || !baseUrl) return reply(500, { error: 'API is not configured.' });
  try {
    const upstream = await fetch(`${baseUrl}/rest/v1/${resource}?${query}`, {
      headers: { apikey: apiKey, Authorization: `Bearer ${apiKey}` },
      signal: AbortSignal.timeout(15000),
    });
    if (!upstream.ok) {
      console.error('Family API upstream status', upstream.status, endpoint);
      return reply(502, { error: 'Unable to load family data.' });
    }
    return reply(200, { data: encryptData(await upstream.json()) });
  } catch {
    return reply(502, { error: 'Unable to load family data.' });
  }
}

if (import.meta.main) Deno.serve(handleRequest);
