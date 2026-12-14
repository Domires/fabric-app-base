// Tabela dbo.Notas — exemplo de tabela "cada um com o seu", lida e gravada DIRETO pela API de dados (sem função).
// Quem protege é a regra de dono abaixo: o banco só aceita linhas cujo dono_id é o id de quem está logado
// (claims.sub, o mesmo session.user.id da tela). Não há perfil nem regra de negócio aqui.
import { entity, authenticated, uuid, text, boolean, date } from '@microsoft/rayfin-core';

@entity()
// criar: só com o próprio id em dono_id
@authenticated('create', { policy: (claims, item) => claims.sub.eq(item.dono_id) })
// ler e excluir: só as próprias
@authenticated(['read', 'delete'], { policy: (claims, item) => claims.sub.eq(item.dono_id) })
// alterar: só as próprias, sem trocar o dono nem a data de criação
@authenticated('update', {
  policy: (claims, item) => claims.sub.eq(item.dono_id),
  exclude: ['dono_id', 'created_date'],
})
export class Nota {
  @uuid() id!: string;
  @text({ max: 200 }) Titulo!: string;
  @text({ max: 4000, optional: true }) Texto?: string;
  @boolean({ optional: true, default: false }) Fixada?: boolean;
  @date({ optional: true }) Lembrete?: Date;
  @text({ max: 200 }) dono_id!: string; // id de quem criou (claims.sub)
  // preenchidas pela tela (gravação direta: não são à prova de adulteração, ao contrário das tabelas gravadas por função)
  @date({ optional: true }) created_date?: Date;
  @date({ optional: true }) updated_date?: Date;
}
