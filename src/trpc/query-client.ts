import { reportClientError } from "@/server/report-client-error";
import {
  defaultShouldDehydrateQuery,
  MutationCache,
  QueryCache,
  QueryClient,
} from "@tanstack/react-query";
import { TRPCClientError } from "@trpc/client";
import SuperJSON from "superjson";

/**
 * Reports only the procedure and error code, never the input: that can hold
 * private data. Non-tRPC calls (e.g. sign-in) have no procedure path.
 */
function report(
  type: "query" | "mutation",
  key: readonly unknown[] | undefined,
  error: Error,
) {
  const path = key?.[0];
  if (!Array.isArray(path)) return;

  const code = getErrorCode(error);
  // Already reported by the tRPC route handler.
  if (error instanceof TRPCClientError && code === "INTERNAL_SERVER_ERROR") {
    return;
  }

  reportClientError({ type, path: path.join("."), code }).catch(
    (reportError: unknown) =>
      console.warn("[client-error] report failed", reportError),
  );
}

function getErrorCode(error: Error): string {
  // Server-side callers throw TRPCError (code), the browser TRPCClientError (data.code).
  const { code, data } = error as {
    code?: unknown;
    data?: { code?: unknown } | null;
  };
  const value = data?.code ?? code;
  return typeof value === "string" ? value : "NO_RESPONSE";
}

export const createQueryClient = () =>
  new QueryClient({
    queryCache: new QueryCache({
      onError: (error, query) => report("query", query.queryKey, error),
    }),
    mutationCache: new MutationCache({
      onError: (error, _variables, _context, mutation) =>
        report("mutation", mutation.options.mutationKey, error),
    }),
    defaultOptions: {
      queries: {
        // With SSR, we usually want to set some default staleTime
        // above 0 to avoid refetching immediately on the client
        staleTime: 30 * 1000,
      },
      dehydrate: {
        serializeData: SuperJSON.serialize,
        shouldDehydrateQuery: (query) =>
          defaultShouldDehydrateQuery(query) ||
          query.state.status === "pending",
      },
      hydrate: {
        deserializeData: SuperJSON.deserialize,
      },
    },
  });
