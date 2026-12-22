import { createJournalEnvironmentAtoms } from "@t3tools/client-runtime/state/journal";

import { connectionAtomRuntime } from "../connection/runtime";

export const journalEnvironment = createJournalEnvironmentAtoms(connectionAtomRuntime);
