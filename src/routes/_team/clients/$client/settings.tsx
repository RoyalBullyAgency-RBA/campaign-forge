import { createFileRoute, useHydrated, useNavigate, useRouter } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";

import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  CLIENT_NAME_LENGTH,
  clientProfile,
  deleteClient,
  pickVoiceModel,
  renameClient,
  VOICE_MODELS,
  type ClientProfile,
  type VoiceModel,
} from "@/functions/clients";
import { APP_NAME } from "@/lib/app-name";
import { showError } from "@/lib/show-error";
import { ActionForm } from "@/ui/action";
import { ClientHeading } from "@/ui/client-parts";
import { useMe } from "@/ui/me-context";
import { noSuchClient } from "@/ui/no-such-client";
import { Panel, SettingRow } from "@/ui/page";
import { Picker, type Choice } from "@/ui/picker";
import { useAction } from "@/ui/use-action";

// One client's Settings: its name inside the app, the voice model its voices speak with, and
// deleting it. Every teammate sees them; only an Owner or Admin changes them, which the database
// holds too (supabase/migrations/).
export const Route = createFileRoute("/_team/clients/$client/settings")({
  loader: async ({ params }) => {
    const page = await clientProfile({ data: { id: params.client } });
    if (!page) noSuchClient();
    return page;
  },
  head: ({ loaderData }) => ({
    meta: [{ title: `${loaderData ? `${loaderData.client.name} settings · ` : ""}${APP_NAME}` }],
  }),
  component: Settings,
});

/** Whether the teammate on the page changes a client's Settings: an Owner or Admin does. */
function useRunsClients(): boolean {
  return useMe().role !== "member";
}

function Settings() {
  const { client, readAt } = Route.useLoaderData();
  return (
    <>
      <ClientHeading client={client} readAt={readAt} />
      <div className="max-w-[56rem] space-y-8">
        {/* Each starts again from what was saved, each time the client changes. */}
        <General key={`name-${client.version}`} client={client} />
        <Voice key={`voice-${client.version}`} client={client} />
        <DangerZone client={client} />
      </div>
    </>
  );
}

function General({ client }: { client: ClientProfile }) {
  const router = useRouter();
  const ready = useHydrated();
  const runs = useRunsClients();
  const [name, setName] = useState(client.name);
  const changed = name.trim() !== "" && name.trim() !== client.name;

  const rename = async () => {
    const renamed = await renameClient({
      data: { id: client.id, version: client.version, name },
    });
    if (!renamed.ok) {
      showError(renamed.error);
      return;
    }
    // The frame and the agency's pages read the client again, so the new name shows everywhere.
    await router.invalidate();
    toast.success("Client renamed");
  };

  return (
    <ActionForm onSubmit={rename}>
      <Panel
        title="General"
        description={runs ? undefined : "Only an owner or admin can change a client's settings."}
        footer={
          <Button type="submit" size="sm" disabled={!runs || !changed}>
            Rename client
          </Button>
        }
      >
        <SettingRow
          label="Internal name"
          htmlFor="client-name"
          description={`What the team calls this client in ${APP_NAME}. Content uses the name in content from Business.`}
        >
          <Input
            id="client-name"
            className="h-9 w-full md:max-w-[20rem]"
            autoComplete="off"
            maxLength={CLIENT_NAME_LENGTH}
            disabled={!ready || !runs}
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
        </SettingRow>
      </Panel>
    </ActionForm>
  );
}

const VOICE_MODEL_NAMES: Record<VoiceModel, string> = {
  eleven_v4: "Eleven v4",
  eleven_v4_turbo: "Eleven v4 Turbo",
  eleven_v3: "Eleven v3",
};

const VOICE_CHOICES: Choice<VoiceModel>[] = VOICE_MODELS.map((model) => ({
  value: model,
  label: VOICE_MODEL_NAMES[model],
}));

function Voice({ client }: { client: ClientProfile }) {
  const router = useRouter();
  const runs = useRunsClients();
  const [model, setModel] = useState(client.voiceModel);

  const pick = useAction(async (picked: VoiceModel) => {
    setModel(picked);
    const saved = await pickVoiceModel({
      data: { id: client.id, version: client.version, voiceModel: picked },
    });
    if (!saved.ok) {
      setModel(client.voiceModel);
      showError(saved.error);
      return;
    }
    await router.invalidate();
    toast.success(`Voice model set to ${VOICE_MODEL_NAMES[picked]}`);
  });

  return (
    <Panel title="Voice" description="Used for every voice-over and every Hear it for this client.">
      <SettingRow
        label="Voice model"
        htmlFor="voice-model"
        description="Every model reads how a name is said, so any of them works."
      >
        <Picker
          id="voice-model"
          name="Voice model"
          value={model}
          choices={VOICE_CHOICES}
          onPick={pick.run}
          disabled={!runs || pick.busy}
          className="w-full md:w-72"
        />
      </SettingRow>
    </Panel>
  );
}

/** A delete button: white on a red dark enough to read it by (WCAG 1.4.3). */
const DELETE = "bg-red-700 text-white hover:bg-red-700/90";

function DangerZone({ client }: { client: ClientProfile }) {
  const router = useRouter();
  const navigate = useNavigate();
  const runs = useRunsClients();
  const [asking, setAsking] = useState(false);

  const remove = async () => {
    const deleted = await deleteClient({ data: { id: client.id } });
    if (!deleted.ok) {
      showError(deleted.error);
      return;
    }
    setAsking(false);
    // Off its pages first, which would find it gone, then the frame reads the clients again.
    await navigate({ to: "/clients" });
    await router.invalidate();
    toast.success(`${client.name} deleted`);
  };

  return (
    <Panel title="Danger zone" danger>
      <SettingRow
        label="Delete client"
        description={`Removes this client from ${APP_NAME} for everyone on the team. ${
          runs ? "You can't undo this." : "Only an owner or admin can delete a client."
        }`}
      >
        <Button
          variant="destructive"
          size="sm"
          className={DELETE}
          disabled={!runs}
          onClick={() => setAsking(true)}
        >
          Delete client
        </Button>
      </SettingRow>
      <AlertDialog open={asking} onOpenChange={setAsking}>
        <AlertDialogContent className="max-w-md">
          <AlertDialogHeader>
            <AlertDialogTitle>Delete {client.name}?</AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="space-y-3">
                <p>This removes from {APP_NAME}:</p>
                <ul className="list-disc space-y-1 pl-5 font-medium text-foreground">
                  <li>its business details</li>
                </ul>
                <p>You can&apos;t undo this.</p>
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel asChild>
              <Button variant="outline">Keep client</Button>
            </AlertDialogCancel>
            <Button variant="destructive" className={DELETE} onClick={remove}>
              Delete {client.name}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Panel>
  );
}
