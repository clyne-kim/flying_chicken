export declare const SCHEMA: number;
export declare const LEGACY_SCHEMA: number;
export declare const LEGACY_LAST: number;
export declare const stagesText: (stages: readonly unknown[]) => string;
export declare const publishedText: (schema: number, rev: number, stages: readonly unknown[]) => string;
export declare const revText: (rev: number) => string;

export interface PublishedFile {
  readonly rev: number;
  readonly stages: readonly { readonly id: number }[];
}

export interface PublishPlan {
  readonly v3: { readonly rev: number; readonly text: string } | null;
  readonly v2: { readonly rev: number; readonly text: string } | null;
}

export declare const planPublish: (
  stages: readonly { readonly id: number }[],
  current: PublishedFile | null,
  legacy: PublishedFile | null,
  builtRev: number,
) => PublishPlan;
