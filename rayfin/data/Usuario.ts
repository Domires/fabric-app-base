// Tabela dbo.Usuarios — perfil de cada pessoa no app (a lista de perfis fica em rayfin/functions/src/entidades.ts).
// Quem não está aqui recebe o PERFIL_PADRAO (ou fica sem acesso, se ele for null).
// Os primeiros administradores vêm do segredo ADMINS (npx rayfin secret set ADMINS).
import { entity, authenticated, uuid, text, boolean, date } from '@microsoft/rayfin-core';

@entity()
// Cada um lê só a própria linha direto; o cadastro é feito pelas funções (só administradores).
@authenticated('read', {
  policy: (claims, item) => claims.email.eq(item.Email),
})
export class Usuario {
  @uuid() id!: string;
  @text({ max: 320 }) Email!: string;
  @text({ max: 200, optional: true }) Nome?: string;
  // texto (e não @set) de propósito: mudar a lista de perfis não exige mudar o banco
  @text({ max: 20 }) Perfil!: string;
  @boolean({ optional: true, default: true }) Ativo?: boolean;
  @date({ optional: true }) created_date?: Date;
  @date({ optional: true }) updated_date?: Date;
  @text({ max: 320, optional: true }) created_by?: string;
}
