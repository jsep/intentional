import { bundleWorkflowCode } from "@temporalio/worker";

import { LIFE_WORKFLOW_BUNDLE_FILE } from "../src/life/lifeWorkflowBundle.ts";

/**
 * Temporal's worker loads a native bridge from disk, so the server loads the SDK from
 * node_modules at runtime. Self-hosted servers run from a checkout where it is installed; the
 * official installers do not stage it, and there the life engine reports itself unavailable.
 */
export const isLifeEngineDependency = (id: string) => id.startsWith("@temporalio/");

/**
 * Prebuilds the life-item Temporal workflow into the server's output. A packaged server has no
 * TypeScript source to bundle at startup, so the worker loads this file instead.
 */
export const lifeWorkflowBundlePlugin = () => ({
  name: "intentional:life-workflow-bundle",
  async generateBundle(this: {
    emitFile: (file: { type: "asset"; fileName: string; source: string }) => string;
  }) {
    const { code } = await bundleWorkflowCode({
      workflowsPath: new URL("../src/life/lifeItemWorkflow.ts", import.meta.url).pathname,
    });
    this.emitFile({ type: "asset", fileName: LIFE_WORKFLOW_BUNDLE_FILE, source: code });
  },
});
