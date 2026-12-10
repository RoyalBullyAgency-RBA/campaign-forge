// A client's Reference objects on its Profile: things that appear in its content and never speak,
// such as a roof cricket or the company truck. Each row shows an object's name and its photos, and
// no voice. Add object and Edit open a row to change: its name and photos wait for Save, and Cancel
// leaves it as it was. Delete object asks first.
import { useRouter } from "@tanstack/react-router";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { useId, useState } from "react";
import { toast } from "sonner";

import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  addObject,
  deleteObject,
  saveObject,
  type ReferenceObject,
} from "@/functions/reference-objects";
import { tooManyPhotos } from "@/lib/photos";
import { OBJECT_NAME_LENGTH, objectForm, photoCount } from "@/lib/reference-objects";
import { addedOf, draftsOf, keptOf, photosChanged } from "@/lib/photo-drafts";
import { showError } from "@/lib/show-error";
import { cn } from "@/lib/utils";
import { ActionForm } from "@/ui/action";
import { HELP, Panel } from "@/ui/page";
import { PhotosField, PhotoTile } from "@/ui/photos";

/** The card that's open on the Profile when it's a new object's. */
export const NEW_OBJECT = "new-object";

const TITLE = "text-sm font-medium leading-6";

/** The Reference objects section of a client's Profile. */
export function ObjectsSection({
  client,
  objects,
  open,
  show,
}: {
  client: { id: string };
  objects: ReferenceObject[];
  /** The Profile's card that's open, if any. One is open at a time. */
  open: string | null;
  show: (card: string | null) => unknown;
}) {
  const close = () => show(null);
  return (
    <Panel
      title="Reference objects"
      description="Anything that appears but never speaks: a roof cricket, the truck, a crew member in the background. Objects have no voice. Add a few photos from different angles."
      actions={
        <Button
          variant="outline"
          size="sm"
          disabled={open !== null}
          onClick={() => show(NEW_OBJECT)}
        >
          <Plus aria-hidden />
          Add object
        </Button>
      }
    >
      {objects.length === 0 && open !== NEW_OBJECT ? (
        <p className={cn(HELP, "px-4 py-3")}>No reference objects. This is optional.</p>
      ) : (
        <ul className="divide-y">
          {objects.map((object) => (
            <li key={object.id}>
              {open === object.id ? (
                <ObjectEditor client={client} object={object} close={close} />
              ) : (
                <ObjectRow object={object} edit={open === null ? () => show(object.id) : null} />
              )}
            </li>
          ))}
          {open === NEW_OBJECT && (
            <li>
              <ObjectEditor client={client} close={close} />
            </li>
          )}
        </ul>
      )}
    </Panel>
  );
}

/** An object as its row shows it: its name, how many photos, the photos, and Edit. */
function ObjectRow({
  object,
  edit,
}: {
  object: ReferenceObject;
  /** Opens it to change, or null while another card is open. */
  edit: (() => unknown) | null;
}) {
  return (
    <div className="flex flex-wrap items-start gap-x-6 gap-y-3 px-4 py-3">
      <div className="w-48 shrink-0">
        <h3 className={TITLE}>{object.name}</h3>
        <p className={HELP}>{photoCount(object.photos.length)}</p>
      </div>
      <div className="flex min-w-0 flex-1 flex-wrap gap-2">
        {object.photos.length === 0 ? (
          <p className={HELP}>No photos yet.</p>
        ) : (
          object.photos.map((photo) => (
            <PhotoTile key={photo.file} src={photo.url} name={photo.name} size="sm" />
          ))
        )}
      </div>
      {edit && (
        <Button variant="outline" size="sm" onClick={edit}>
          <Pencil aria-hidden />
          Edit
        </Button>
      )}
    </div>
  );
}

/** An open row: a new object, or one the client has, to change and save, or leave as it was. */
function ObjectEditor({
  client,
  object,
  close,
}: {
  client: { id: string };
  /** The object as it is, or undefined for a new one. */
  object?: ReferenceObject;
  close: () => unknown;
}) {
  const router = useRouter();
  const field = useId();
  const [name, setName] = useState(object?.name ?? "");
  const [photos, setPhotos] = useState(() => draftsOf(object?.photos ?? []));
  const [asking, setAsking] = useState(false);

  const named = name.trim();
  const changed =
    object === undefined || named !== object.name || photosChanged(photos, object.photos);
  const ready = named !== "" && changed;

  const save = async () => {
    if (!ready) return;
    const draft = { name: named, kept: keptOf(photos), added: addedOf(photos) };
    const saved =
      object === undefined
        ? await addObject({ data: objectForm({ client: client.id }, draft) })
        : await saveObject({
            data: objectForm({ id: object.id, version: object.version }, draft),
          });
    if (!saved.ok) {
      showError(saved.error);
      return;
    }
    await router.invalidate();
    await close();
    toast.success(`${named} ${object === undefined ? "added" : "saved"}`);
  };

  const remove = async () => {
    if (object === undefined) return;
    const deleted = await deleteObject({ data: { id: object.id } });
    if (!deleted.ok) {
      showError(deleted.error);
      return;
    }
    setAsking(false);
    await close();
    await router.invalidate();
    toast.success(`${object.name} deleted`);
  };

  return (
    <ActionForm onSubmit={save} className="bg-muted/30">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b bg-card px-4 py-3">
        <h3 className={TITLE}>{object === undefined ? "New object" : `Editing ${object.name}`}</h3>
        <div className="flex shrink-0 items-center gap-2">
          <Button type="button" variant="ghost" size="sm" onClick={close}>
            Cancel
          </Button>
          <Button type="submit" size="sm" disabled={!ready}>
            {object === undefined ? "Add object" : "Save object"}
          </Button>
        </div>
      </div>
      <div className="space-y-4 p-4">
        <div className="grid max-w-sm gap-1.5">
          <label htmlFor={`${field}-name`} className="text-sm font-medium">
            Name
          </label>
          <Input
            id={`${field}-name`}
            className="h-9"
            autoComplete="off"
            maxLength={OBJECT_NAME_LENGTH}
            placeholder="Roof cricket"
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
        </div>
        <div role="group" aria-labelledby={`${field}-photos`} className="space-y-2">
          <p id={`${field}-photos`} className="text-sm font-medium">
            Photos
          </p>
          <PhotosField photos={photos} set={setPhotos} tooMany={tooManyPhotos("An object")} />
        </div>
        {object !== undefined && (
          <AlertDialog open={asking} onOpenChange={setAsking}>
            {/* The button is the dialog's trigger, so closing the dialog puts focus back on it. */}
            <AlertDialogTrigger asChild>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="-ml-2 text-red-400 hover:text-red-300"
              >
                <Trash2 aria-hidden />
                Delete object
              </Button>
            </AlertDialogTrigger>
            <AlertDialogContent className="max-w-md">
              <AlertDialogHeader>
                <AlertDialogTitle>Delete {object.name}?</AlertDialogTitle>
                <AlertDialogDescription>
                  {object.photos.length === 0
                    ? "This removes the object from this client."
                    : `This removes the object and its ${photoCount(object.photos.length)} from this client.`}
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel asChild>
                  <Button type="button" variant="outline">
                    Keep it
                  </Button>
                </AlertDialogCancel>
                <Button
                  type="button"
                  className="bg-red-700 text-white hover:bg-red-700/90"
                  onClick={remove}
                >
                  Delete object
                </Button>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        )}
      </div>
    </ActionForm>
  );
}
