export function invalidSettings(
  env: Record<string, string | undefined>,
  launch?: boolean,
): string[];
export function appOrigin(env: Record<string, string | undefined>): string;
export function catalogPreview(
  env: Record<string, string | undefined>,
): boolean;
