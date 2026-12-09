// Tabela dbo.Usuarios — perfis do app (admin/usuario). Quem não está aqui entra como "usuario".
// Os primeiros administradores vêm do segredo ADMINS (npx rayfin secret set ADMINS).
import { entity, authenticated, uuid, text, boolean } from '@microsoft/rayfin-core';

@entity()
// Cada um lê só a própria linha direto; o cadastro é feito pelas funções (só administradores).
@authenticated('read', {
  policy: (claims, item) => claims.email.eq(item.Email),
})
export class Usuario {
  @uuid() id!: string;
  @text({ max: 320 }) Email!: string;
  @text({ max: 200, optional: true }) Nome?: string;
  @text({ max: 20 }) Perfil!: string; // "admin" ou "usuario"
  @boolean({ optional: true, default: true }) Ativo?: boolean;
  @text({ max: 40, optional: true }) created_date?: string;
  @text({ max: 40, optional: true }) updated_date?: string;
  @text({ max: 320, optional: true }) created_by?: string;
}
