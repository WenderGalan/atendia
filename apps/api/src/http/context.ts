import { z } from 'zod';

/** Usuário autenticado injetado pelo hook de sessão. */
export const id = (req: any) => String(req.userId);

/** Lê e valida o parâmetro de rota `:id`. */
export const params = (req: any) => z.object({ id: z.string().min(1) }).parse(req.params).id;
