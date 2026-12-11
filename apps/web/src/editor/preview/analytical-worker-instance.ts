import { createAnalyticalWorkerClient } from "../../simulation";

/** The client the application uses. The worker starts on the first analysis. */
export const defaultAnalyticalClient = createAnalyticalWorkerClient();
