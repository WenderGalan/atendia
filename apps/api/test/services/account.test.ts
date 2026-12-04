import { describe, expect, it } from 'vitest';
import { accountPayload } from '../../src/services/account.js';
import { passwordInput, profileInput } from '../../src/http/schemas/account.schema.js';

const profile = {
  name: '  Marina Alves ',
  login: ' Marina.Alves ',
  avatar: '',
};

describe('dados da conta', () => {
  it('normaliza nome e usuário', () => {
    const data = profileInput.parse(profile);
    expect(data).toEqual({
      name: 'Marina Alves',
      login: 'marina.alves',
      avatar: '',
    });
  });

  it('rejeita usuário com caracteres inválidos ou curto', () => {
    expect(() => profileInput.parse({ ...profile, login: 'marina alves' })).toThrow();
    expect(() => profileInput.parse({ ...profile, login: 'ab' })).toThrow();
  });

  it('aceita foto em data URL e rejeita outros formatos', () => {
    const data = profileInput.parse({
      ...profile,
      avatar: 'data:image/jpeg;base64,AAAA',
    });
    expect(data.avatar).toBe('data:image/jpeg;base64,AAAA');
    expect(profileInput.parse({ ...profile, avatar: null }).avatar).toBe('');
    expect(() =>
      profileInput.parse({ ...profile, avatar: 'https://exemplo.com/foto.png' }),
    ).toThrow();
    expect(() =>
      profileInput.parse({ ...profile, avatar: 'data:text/html;base64,AAAA' }),
    ).toThrow();
  });

  it('expõe apenas os campos públicos da conta', () => {
    expect(
      accountPayload({
        _id: 'abc',
        name: 'Marina',
        login: 'marina',
        avatar: 'data:image/png;base64,AAAA',
        passwordHash: 'segredo',
        sessionHashes: ['hash'],
      }),
    ).toEqual({
      id: 'abc',
      name: 'Marina',
      login: 'marina',
      avatar: 'data:image/png;base64,AAAA',
    });
  });
});

describe('troca de senha', () => {
  it('exige a senha atual e uma nova senha com pelo menos 6 caracteres', () => {
    expect(() => passwordInput.parse({ currentPassword: '', newPassword: '123456' })).toThrow();
    expect(() =>
      passwordInput.parse({ currentPassword: 'atual123', newPassword: '12345' }),
    ).toThrow();
    expect(
      passwordInput.parse({ currentPassword: 'atual123', newPassword: 'nova123' }),
    ).toMatchObject({ newPassword: 'nova123' });
  });
});
