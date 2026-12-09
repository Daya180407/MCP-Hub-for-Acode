export interface AppState {
  baseUrl: string;
  cacheFile: any;
  cacheFileUrl: string;
  ctx: any;
  page: any;
}

const s: AppState = { baseUrl: "", cacheFile: null, cacheFileUrl: "", ctx: null, page: null };
export const state = s;

export function initStorage(baseUrl: string, page: any, cacheFile: any, cacheFileUrl: string, ctx: any) {
  s.baseUrl = baseUrl;
  s.page = page;
  s.cacheFile = cacheFile;
  s.cacheFileUrl = cacheFileUrl;
  s.ctx = ctx;
}
