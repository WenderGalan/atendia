export type AddressSuggestion = {
  label: string;
  street: string;
  number: string;
  neighborhood: string;
  city: string;
  state: string;
  postalCode: string;
};

function textKey(value: string) {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function toSuggestion(item: any): AddressSuggestion {
  const a = item?.address || {};
  return {
    label: String(item?.display_name || '').trim(),
    street: String(a.road || a.pedestrian || a.footway || a.residential || '').trim(),
    number: String(a.house_number || '').trim(),
    neighborhood: String(a.suburb || a.neighbourhood || a.city_district || a.quarter || '').trim(),
    city: String(a.city || a.town || a.village || a.municipality || '').trim(),
    state: String(a['ISO3166-2-lvl4']?.replace(/^BR-/, '') || a.state_code || a.state || '').trim(),
    postalCode: String(a.postcode || '').trim(),
  };
}

export function normalizeNominatim(items: any[]): AddressSuggestion[] {
  const groups = new Map<
    string,
    { empty?: AddressSuggestion; numbered: Map<string, AddressSuggestion> }
  >();
  for (const item of items) {
    const suggestion = toSuggestion(item);
    if (!suggestion.label || !suggestion.street || !suggestion.city) continue;
    const groupKey = [
      textKey(suggestion.street),
      textKey(suggestion.neighborhood),
      textKey(suggestion.city),
    ].join('|');
    const group: { empty?: AddressSuggestion; numbered: Map<string, AddressSuggestion> } =
      groups.get(groupKey) || { numbered: new Map() };
    if (suggestion.number) {
      const numberKey = textKey(suggestion.number);
      if (!group.numbered.has(numberKey)) group.numbered.set(numberKey, suggestion);
      group.empty = undefined;
    } else if (!group.empty && group.numbered.size === 0) {
      group.empty = suggestion;
    }
    groups.set(groupKey, group);
  }
  const result: AddressSuggestion[] = [];
  for (const group of groups.values()) {
    if (group.numbered.size) result.push(...group.numbered.values());
    else if (group.empty) result.push(group.empty);
  }
  return result.slice(0, 5);
}

export function normalizeReverseGeocode(item: any): AddressSuggestion | null {
  const suggestion = toSuggestion(item);
  // Sem rua não dá para montar um endereço de entrega confiável; o atendimento
  // pede o endereço em texto em vez de inventar ou apagar o endereço atual.
  if (!suggestion.street) return null;
  return suggestion;
}

export async function reverseGeocode(
  latitude: number,
  longitude: number,
): Promise<AddressSuggestion | null> {
  const url = new URL('https://nominatim.openstreetmap.org/reverse');
  url.searchParams.set('format', 'jsonv2');
  url.searchParams.set('addressdetails', '1');
  url.searchParams.set('zoom', '18');
  url.searchParams.set('accept-language', 'pt-BR');
  url.searchParams.set('lat', String(latitude));
  url.searchParams.set('lon', String(longitude));
  const response = await fetch(url, {
    headers: {
      'User-Agent': 'AtendIA/1.0 (+https://atendia.wendergalan.com.br)',
      Accept: 'application/json',
    },
    signal: AbortSignal.timeout(8_000),
  });
  if (!response.ok) throw new Error('Não foi possível localizar o endereço agora.');
  const data = (await response.json().catch(() => null)) as any;
  if (!data || data.error) return null;
  return normalizeReverseGeocode(data);
}

export async function searchAddress(query: string): Promise<AddressSuggestion[]> {
  const url = new URL('https://nominatim.openstreetmap.org/search');
  url.searchParams.set('format', 'jsonv2');
  url.searchParams.set('addressdetails', '1');
  url.searchParams.set('limit', '8');
  url.searchParams.set('dedupe', '1');
  url.searchParams.set('countrycodes', 'br');
  url.searchParams.set('accept-language', 'pt-BR');
  url.searchParams.set('q', query);
  const response = await fetch(url, {
    headers: {
      'User-Agent': 'AtendIA/1.0 (+https://atendia.wendergalan.com.br)',
      Accept: 'application/json',
    },
    signal: AbortSignal.timeout(8_000),
  });
  if (!response.ok) throw new Error('Não foi possível buscar endereços agora.');
  return normalizeNominatim(await response.json());
}
