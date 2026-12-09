// Tabela dbo.Produtos — exemplo completo: textos, números, data, sim/não, relação com Categoria e arquivos.
import { entity, authenticated, uuid, text, int, decimal, boolean } from '@microsoft/rayfin-core';

@entity()
@authenticated('read')
export class Produto {
  @uuid() id!: string;
  @text({ max: 200 }) Nome!: string;
  @text({ max: 2000, optional: true }) Descricao?: string;
  @decimal({ precision: 12, scale: 2, optional: true }) Preco?: number;
  @int({ optional: true }) Estoque?: number;
  @text({ max: 10, optional: true }) DataValidade?: string; // AAAA-MM-DD
  @text({ max: 20, optional: true }) Situacao?: string; // lista fixa, validada nas funções
  @boolean({ optional: true, default: true }) Ativo?: boolean;
  @uuid({ optional: true }) categoria_id?: string; // relação: id de uma Categoria
  @text({ max: 500, optional: true }) Foto?: string; // referência no Storage: fabric://arquivos/...
  @text({ max: 500, optional: true }) Anexo?: string;
  @text({ max: 40, optional: true }) created_date?: string;
  @text({ max: 40, optional: true }) updated_date?: string;
  @text({ max: 320, optional: true }) created_by?: string;
}
