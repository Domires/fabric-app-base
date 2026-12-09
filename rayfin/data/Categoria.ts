// Tabela dbo.Categorias — exemplo de cadastro simples (só administradores gravam).
import { entity, authenticated, uuid, text, boolean } from '@microsoft/rayfin-core';

@entity()
// Leitura direta por qualquer usuário logado; gravação só pelas funções (rayfin/functions), que checam o perfil.
@authenticated('read')
export class Categoria {
  @uuid() id!: string;
  @text({ max: 200 }) Nome!: string;
  @text({ max: 1000, optional: true }) Descricao?: string;
  @boolean({ optional: true, default: true }) Ativo?: boolean;
  // controle (preenchido pelas funções)
  @text({ max: 40, optional: true }) created_date?: string; // data-hora ISO
  @text({ max: 40, optional: true }) updated_date?: string;
  @text({ max: 320, optional: true }) created_by?: string; // e-mail de quem criou
}
