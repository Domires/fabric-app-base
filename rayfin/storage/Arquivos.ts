// Pasta "arquivos" no Storage do app (OneLake): fotos e anexos enviados pelas telas.
// No banco fica só a referência "fabric://arquivos/<mês>/<uuid>__nome.ext".
import { blob, mb, role, StorageObject } from '@microsoft/rayfin-core';

@blob({
  name: 'arquivos',   // não mude depois do primeiro deploy
  maxSize: mb(25),
  onConflict: 'error',
})
// Logado envia e abre. Sem 'update'/'delete': o navegador não sobrescreve nem apaga arquivos.
// ATENÇÃO: remover esta classe apaga a pasta e todos os arquivos.
@role('authenticated', ['create', 'read'])
export class Arquivos extends StorageObject {}
