// Tabela dbo.Produtos — exemplo completo: textos, números, data, sim/não, relação com Categoria e arquivos.
import { entity, authenticated, uuid, text, int, decimal, boolean, date } from '@microsoft/rayfin-core';

@entity()
// Leitura direta só para quem tem perfil admin ou operador no token (claim "perfil", dos dynamic claims).
// Tem de bater com ler: ["operador"] em entidades.ts (o admin sempre entra); o npm test confere.
// Gravação só pelas funções (rayfin/functions), que checam o perfil e as regras de negócio.
@authenticated('read', {
  policy: (claims) => claims.perfil.eq('admin').or(claims.perfil.eq('operador')),
})
export class Produto {
  @uuid() id!: string;
  @text({ max: 200 }) Nome!: string;
  @text({ max: 2000, optional: true }) Descricao?: string;
  @decimal({ precision: 12, scale: 2, optional: true }) Preco?: number;
  @int({ optional: true }) Estoque?: number;
  @date({ optional: true }) DataValidade?: Date; // só a data (tipo "data" em entidades.ts)
  @text({ max: 20, optional: true }) Situacao?: string; // lista fixa, validada nas funções
  @boolean({ optional: true, default: true }) Ativo?: boolean;
  @uuid({ optional: true }) categoria_id?: string; // relação: id de uma Categoria
  @text({ max: 500, optional: true }) Foto?: string; // referência no Storage: fabric://arquivos/...
  @text({ max: 500, optional: true }) Anexo?: string;
  @date({ optional: true }) created_date?: Date;
  @date({ optional: true }) updated_date?: Date;
  @text({ max: 320, optional: true }) created_by?: string;
}
