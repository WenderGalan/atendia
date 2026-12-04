import { describe, expect, it } from 'vitest';
import { normalizeNominatim, normalizeReverseGeocode } from '../../src/integrations/geocode.js';

describe('busca de endereço', () => {
  it('agrupa segmentos repetidos da mesma rua', () => {
    const segment = (postcode: string, neighbourhood: string) => ({
      display_name: `Rua Raul Pires Barbosa, ${neighbourhood}, Chácara Cachoeira, Campo Grande, MS`,
      address: {
        road: 'Rua Raul Pires Barbosa',
        suburb: 'Chácara Cachoeira',
        neighbourhood,
        city: 'Campo Grande',
        state: 'Mato Grosso do Sul',
        postcode,
      },
    });
    const items = normalizeNominatim([
      segment('79040-200', 'Miguel Couto'),
      segment('79040-150', 'Umuarama'),
      segment('79040-120', 'Miguel Couto'),
      segment('79040-131', 'Miguel Couto'),
      {
        display_name: 'Rua Raul Pires Barbosa, 1040, Chácara Cachoeira, Campo Grande, MS',
        address: {
          road: 'Rua Raul Pires Barbosa',
          house_number: '1040',
          suburb: 'Chácara Cachoeira',
          city: 'Campo Grande',
          state: 'Mato Grosso do Sul',
        },
      },
    ]);
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({
      street: 'Rua Raul Pires Barbosa',
      number: '1040',
      city: 'Campo Grande',
    });
  });

  it('normaliza o resultado da geocodificação reversa', () => {
    expect(
      normalizeReverseGeocode({
        display_name: 'Rua das Acácias, 120, Centro, Campo Grande, MS, Brasil',
        address: {
          road: 'Rua das Acácias',
          house_number: '120',
          suburb: 'Centro',
          city: 'Campo Grande',
          state_code: 'MS',
          postcode: '79000-000',
        },
      }),
    ).toMatchObject({
      street: 'Rua das Acácias',
      number: '120',
      neighborhood: 'Centro',
      city: 'Campo Grande',
      state: 'MS',
      postalCode: '79000-000',
    });
    expect(normalizeReverseGeocode({ error: 'Unable to geocode' })).toBeNull();
    expect(
      normalizeReverseGeocode({
        display_name: 'Campo Grande, MS, Brasil',
        address: { city: 'Campo Grande', state_code: 'MS' },
      }),
    ).toBeNull();
  });

  it('normaliza componentes do Nominatim', () => {
    const items = normalizeNominatim([
      {
        display_name: 'Rua das Acácias, 120, Centro, Campo Grande, MS, Brasil',
        address: {
          road: 'Rua das Acácias',
          house_number: '120',
          suburb: 'Centro',
          city: 'Campo Grande',
          state_code: 'MS',
          postcode: '79000-000',
        },
      },
      { display_name: 'Sem rua', address: { city: 'Campo Grande' } },
    ]);
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({
      street: 'Rua das Acácias',
      number: '120',
      neighborhood: 'Centro',
      city: 'Campo Grande',
      state: 'MS',
      postalCode: '79000-000',
    });
  });
});
