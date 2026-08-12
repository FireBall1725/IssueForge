import { AscClient } from "./asc/client.js";
import { AssetMirror } from "./github/assets.js";
import type { ActionInputs, IssueCandidate, Source, SourceResult } from "./types.js";
type ProcessFn = (candidate: IssueCandidate) => Promise<string>;
export declare function runSources(sources: Source[], processFn: ProcessFn): Promise<SourceResult[]>;
export declare function buildSummary(results: SourceResult[]): string;
export declare function buildSources(client: AscClient, appId: string, inputs: ActionInputs, mirror?: AssetMirror): Source[];
export {};
