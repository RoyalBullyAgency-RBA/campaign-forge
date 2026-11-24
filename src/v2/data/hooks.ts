import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/contexts/AuthContext";
import * as clients from "./clients";
import * as preview from "./preview";
import type {
  ApiKeyStatus,
  Client,
  ClientInput,
  DataError,
  Invite,
  KeyProvider,
  Person,
  Role,
} from "./types";

const CLIENTS = ["v2", "clients"];
const CLIENT = ["v2", "client"];
const PREVIEW = ["v2", "preview"];

// Nothing here crosses a network, so being offline changes nothing and a retry helps nothing.
const read = { networkMode: "always", retry: false, staleTime: 0 } as const;
const change = { networkMode: "always", retry: false } as const;

/** Every client, by name. */
export function useClients() {
  return useQuery<Client[], DataError>({
    ...read,
    queryKey: CLIENTS,
    queryFn: () => clients.listClients(),
  });
}

/** One client; `data` is null when it doesn't exist. Pages under a client use useRouteClient. */
export function useClient(id: string) {
  return useQuery<Client | null, DataError>({
    ...read,
    queryKey: [...CLIENT, id],
    queryFn: () => clients.getClient(id),
  });
}

function useClientSave<T>(save: (input: T) => Promise<Client>) {
  const cache = useQueryClient();
  return useMutation<Client, DataError, T>({
    ...change,
    mutationFn: save,
    onSuccess: async (client) => {
      cache.setQueryData([...CLIENT, client.id], client);
      await cache.invalidateQueries({ queryKey: CLIENTS });
    },
  });
}

/** `mutateAsync(input)` gives the client, or rejects with a DataError. */
export function useCreateClient() {
  return useClientSave((input: ClientInput) => clients.createClient(input));
}

export function useUpdateClient() {
  return useClientSave((update: { id: string; input: ClientInput }) =>
    clients.updateClient(update.id, update.input),
  );
}

/** Leave the client's pages straight after: they still show it until then. */
export function useDeleteClient() {
  const cache = useQueryClient();
  return useMutation<void, DataError, string>({
    ...change,
    mutationFn: (id) => clients.deleteClient(id),
    onSuccess: async (_, id) => {
      cache.removeQueries({ queryKey: [...CLIENT, id] });
      await cache.invalidateQueries({ queryKey: CLIENTS });
    },
  });
}

// Who is signed in comes from the old app's AuthContext: the sign-in and its profile.
function useIdentity(): preview.Identity {
  const { user, profile } = useAuth();
  return {
    id: user?.id ?? "",
    name: profile?.full_name ?? "",
    email: profile?.email ?? user?.email ?? "",
  };
}

function usePreview<T>(name: string, show: (me: preview.Identity) => Promise<T>) {
  const me = useIdentity();
  return useQuery<T, DataError>({
    ...read,
    queryKey: [...PREVIEW, name, me],
    queryFn: () => show(me),
  });
}

function usePreviewChange<T, R>(make: (input: T, me: preview.Identity) => Promise<R>) {
  const me = useIdentity();
  const cache = useQueryClient();
  return useMutation<R, DataError, T>({
    ...change,
    mutationFn: (input) => make(input, me),
    onSuccess: () => cache.invalidateQueries({ queryKey: PREVIEW }),
  });
}

/** The signed-in person: their name and email, and the role the preview shows them as. */
export const useCurrentPerson = () => usePreview<Person>("me", preview.currentPerson);

/** Part 1 only: see the screens as an Owner, Admin or Member. */
export const useViewAs = () => usePreviewChange((role: Role) => preview.viewAs(role));

export const useChangeAccount = () =>
  usePreviewChange((account: { name: string; email: string }, me) =>
    preview.changeAccount(me, account),
  );

export const usePeople = () => usePreview<Person[]>("people", preview.listPeople);

export const useChangePerson = () =>
  usePreviewChange(({ id, ...person }: { id: string; name: string; role: Role }, me) =>
    preview.changePerson(me, id, person),
  );

export const useRemovePerson = () =>
  usePreviewChange((id: string, me) => preview.removePerson(me, id));

export const useInvites = () => usePreview<Invite[]>("invites", preview.listInvites);

export const useCreateInvite = () =>
  usePreviewChange((invite: { name: string; email: string; role: Role }) =>
    preview.createInvite(invite),
  );

export const useCancelInvite = () => usePreviewChange((id: string) => preview.cancelInvite(id));

export const useApiKeys = () => usePreview<ApiKeyStatus[]>("api-keys", preview.listApiKeys);

/** Adds or replaces. Takes only which provider: the typed key must never leave its input. */
export const useConnectKey = () =>
  usePreviewChange((provider: KeyProvider) => preview.connectKey(provider));

export const useDisconnectKey = () =>
  usePreviewChange((provider: KeyProvider) => preview.disconnectKey(provider));

/** Signs out of the app and forgets the preview. */
export function useSignOut() {
  const { signOut } = useAuth();
  return async () => {
    await signOut();
    preview.resetPreview();
  };
}
