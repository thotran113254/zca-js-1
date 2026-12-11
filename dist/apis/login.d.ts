import type { ContextBase } from "../context.js";
export declare function login(ctx: ContextBase, encryptParams: boolean): Promise<Record<string, unknown> | null>;
export type ServerInfoOptions = {
    /** `dr_config.supportMaintenance` from a previous server info response, -1 if unknown */
    spMtn?: number;
    /** `dr_config.bucketId` from a previous server info response, -1 if unknown */
    bkt?: number;
    /** Zalo Web sends the string "null" after login */
    floatMenuPos?: string;
    /** `viewerkey` from a previous getLoginInfo response, only sent before the session is established */
    viewerKey?: string;
};
export declare function getServerInfo(ctx: ContextBase, options?: ServerInfoOptions): Promise<any>;
