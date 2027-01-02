export interface RetryableQuery {
  isLoadingError: boolean;
  error: unknown;
  refetch: () => unknown;
}

export interface QueryErrorState {
  error: unknown;
  onRetry: () => void;
}

export function retryQueries(queries: readonly RetryableQuery[]): () => void {
  return () => {
    for (const query of queries) void query.refetch();
  };
}

/** One first-load error gate for a page's required queries. */
export function queryErrorState(
  queries: readonly RetryableQuery[],
): QueryErrorState | null {
  const failed = queries.filter((query) => query.isLoadingError);
  if (failed.length === 0) return null;
  return {
    error: failed[0].error,
    onRetry: retryQueries(failed),
  };
}
