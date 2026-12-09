// Pastas do Storage. Só as classes desta lista `schema` são criadas no deploy.
import { Arquivos } from './Arquivos.js';

export type AppStorageSchema = {
  arquivos: Arquivos;
};

export const schema = [Arquivos];
