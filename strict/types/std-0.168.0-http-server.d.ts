// The parts of https://deno.land/std@0.168.0/http/server.ts the functions use.

interface ConnInfo {
  readonly localAddr: Deno.Addr;
  readonly remoteAddr: Deno.Addr;
}

type Handler = (request: Request, connInfo: ConnInfo) => Response | Promise<Response>;

interface ServeInit extends Partial<Deno.ListenOptions> {
  signal?: AbortSignal;
  onError?: (error: unknown) => Response | Promise<Response>;
  onListen?: (params: { hostname: string; port: number }) => void;
}

export declare function serve(handler: Handler, options?: ServeInit): Promise<void>;

// Without this, a declaration file exports everything in it.
export {};
