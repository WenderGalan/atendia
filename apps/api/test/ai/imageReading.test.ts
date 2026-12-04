import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../src/config.js', () => ({
  config: {
    OPENROUTER_API_KEY: 'test-key',
    OPENROUTER_IMAGE_MODEL: 'google/gemini-2.5-flash-lite',
    WAHA_URL: 'http://waha:3000',
    WAHA_API_KEY: 'waha-test-key',
  },
}));
vi.mock('../../src/db/models.js', () => ({ Settings: {}, KnowledgeTopic: {} }));
vi.mock('../../src/services/categories.js', () => ({ ensureCategories: vi.fn() }));

import { describeImage, validateModels } from '../../src/ai.js';
import { waha } from '../../src/integrations/waha.js';

afterEach(() => vi.unstubAllGlobals());

describe('leitura de imagens', () => {
  it('envia imagem e legenda ao modelo visual configurado', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () =>
          new Response(
            JSON.stringify({
              choices: [{ finish_reason: 'stop', message: { content: 'Arroz 5 kg, R$ 19,90.' } }],
            }),
            { status: 200 },
          ),
      ),
    );
    const description = await describeImage(
      Buffer.from('image-bytes'),
      'image/png',
      'Esse preço está certo?',
    );
    expect(description).toBe('Arroz 5 kg, R$ 19,90.');
    const [url, options] = vi.mocked(fetch).mock.calls[0];
    expect(url).toBe('https://openrouter.ai/api/v1/chat/completions');
    const request = JSON.parse(options!.body as string);
    expect(request.model).toBe('google/gemini-2.5-flash-lite');
    expect(request.messages[1].content[0].text).toContain('Esse preço está certo?');
    expect(request.messages[1].content[1].image_url.url).toBe(
      `data:image/png;base64,${Buffer.from('image-bytes').toString('base64')}`,
    );
  });
  it('rejeita formato inválido e descrição incompleta', async () => {
    await expect(describeImage(Buffer.from('data'), 'application/pdf')).rejects.toThrow(
      'Formato de imagem não suportado',
    );
    vi.stubGlobal('fetch', vi.fn());
    expect(fetch).not.toHaveBeenCalled();
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () =>
          new Response(
            JSON.stringify({
              choices: [{ finish_reason: 'length', message: { content: 'Preço R$' } }],
            }),
            { status: 200 },
          ),
      ),
    );
    await expect(describeImage(Buffer.from('data'), 'image/jpeg')).rejects.toThrow(
      'Descrição da imagem incompleta',
    );
  });
  it('valida suporte a imagem no catálogo do OpenRouter', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async (url: string) =>
          new Response(
            JSON.stringify({
              data: url.includes('input_modalities=image')
                ? [
                    {
                      id: 'google/gemini-2.5-flash-lite',
                      architecture: { input_modalities: ['text', 'image'] },
                      endpoints: ['/api/v1/chat/completions'],
                    },
                  ]
                : url.includes('transcription')
                  ? []
                  : [
                      {
                        id: 'text-model',
                        architecture: { input_modalities: ['text'] },
                        endpoints: ['/api/v1/chat/completions'],
                      },
                    ],
            }),
            { status: 200 },
          ),
      ),
    );
    const result = await validateModels(
      'test-key',
      'text-model',
      '',
      '',
      'google/gemini-2.5-flash-lite',
    );
    expect(result.image).toBe(true);
    await expect(
      validateModels('test-key', 'text-model', '', '', 'image-only-wrong'),
    ).rejects.toThrow('Modelo de imagem incompatível');
  });
});

describe('download de mídia do WAHA', () => {
  it('usa a origem configurada mesmo se o WAHA devolver localhost', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () =>
          new Response(Buffer.from('file'), {
            status: 200,
            headers: { 'content-type': 'image/jpeg' },
          }),
      ),
    );
    const media = await waha.media('http://localhost:3000/api/files/default/photo.jpg');
    expect(media.type).toBe('image/jpeg');
    expect(media.bytes.toString()).toBe('file');
    expect(String(vi.mocked(fetch).mock.calls[0][0])).toBe(
      'http://waha:3000/api/files/default/photo.jpg',
    );
  });
  it('rejeita caminhos fora da API de arquivos', async () => {
    await expect(waha.media('http://localhost:3000/api/sessions')).rejects.toThrow(
      'URL de mídia inválida',
    );
  });
});
