import type { playerFor } from './links';

export const player = $state({
  active: undefined as (NonNullable<ReturnType<typeof playerFor>> & { match?: string }) | undefined,
  request: 0,
  title: '',
});
