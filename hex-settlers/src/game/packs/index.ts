import type { Pack } from '../types';
import { base } from './base';
import { frontier } from './frontier';

/** Every pack the server and client know about. Add yours here. */
export const PACKS: Record<string, Pack> = { base, frontier };
export const packOf = (id: string) => PACKS[id] ?? base;
