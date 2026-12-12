declare module 'pulltorefreshjs' {
  interface Options {
    mainElement?: string;
    distMax?: number;
    distThreshold?: number;
    distReload?: number;
    instructionsPullToRefresh?: string;
    instructionsReleaseToRefresh?: string;
    instructionsRefreshing?: string;
    onRefresh?: () => void | Promise<unknown>;
  }
  const PullToRefresh: {
    init(options?: Options): { destroy(): void };
    destroyAll(): void;
  };
  export default PullToRefresh;
}
