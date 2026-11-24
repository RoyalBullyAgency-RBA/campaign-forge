import { useRef, type ChangeEvent } from "react";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { LogoOnBoth } from "@/v2/components/Logo";
import { FieldError } from "@/v2/components/States";
import { IMAGE_ACCEPT, MAX_IMAGE_MB, type ClientImage, type Field } from "@/v2/data";
import { Picture, Pictures } from "./FieldValue";
import { FieldGroup, TextField } from "./TextField";
import { useFocusNext } from "./useFocusNext";

type Props = {
  id: string;
  field: Field;
  /** One of them, such as "logo". */
  one: string;
  value: ClientImage[];
  onChange: (value: ClientImage[]) => void;
  /** Chosen files, to check and add, or to put in place of the image with an id. */
  onChoose: (files: File[], replacing?: string) => void;
  /** Why files were refused, and anything else wrong here. */
  problems: string[];
};

/** Pictures to add, name, replace and remove. */
export function ImagesField({ id, field, one, value, onChange, onChoose, problems }: Props) {
  const adding = useRef<HTMLInputElement>(null);
  const replacing = useRef<HTMLInputElement>(null);
  const replaced = useRef("");
  const focusNext = useFocusNext();
  const name = one[0].toUpperCase() + one.slice(1);

  const chooser = (multiple: boolean) => ({
    type: "file",
    accept: IMAGE_ACCEPT,
    multiple,
    hidden: true,
    onChange: (event: ChangeEvent<HTMLInputElement>) => {
      const files = [...(event.target.files ?? [])];
      // So choosing the same file again is noticed.
      event.target.value = "";
      if (files.length) onChoose(files, multiple ? undefined : replaced.current);
    },
  });

  return (
    <FieldGroup label={field.label} help={field.help}>
      <p className="-mt-1 text-sm text-muted-foreground">
        PNG, JPG or WebP, up to {MAX_IMAGE_MB} MB each.
      </p>
      {value.length > 0 && (
        <Pictures>
          {value.map((image, index) => (
            <li key={image.id} className="min-w-0">
              <div role="group" aria-label={`${name} ${index + 1}`} className="grid min-w-0 grid-cols-1 gap-2">
                {field.key === "logos" ? <LogoOnBoth image={image} /> : <Picture image={image} />}
                {field.shape === "namedImages" ? (
                  <TextField
                    id={`${id}-${image.id}-name`}
                    label="Name"
                    value={image.name}
                    onChange={(text) =>
                      onChange(
                        value.map((each) => (each.id === image.id ? { ...each, name: text } : each)),
                      )
                    }
                  />
                ) : (
                  <p className="break-words text-sm text-muted-foreground">{image.name}</p>
                )}
                <div className="flex flex-wrap gap-2">
                  {field.key === "logos" && (
                    <Button
                      type="button"
                      variant="outline"
                      aria-label={`Replace ${one} ${index + 1}`}
                      onClick={() => {
                        replaced.current = image.id;
                        replacing.current?.click();
                      }}
                    >
                      Replace
                    </Button>
                  )}
                  <Button
                    type="button"
                    variant="outline"
                    aria-label={`Remove ${one} ${index + 1}`}
                    onClick={() => {
                      onChange(value.filter((each) => each.id !== image.id));
                      focusNext(`${id}-add`);
                    }}
                  >
                    Remove
                  </Button>
                </div>
              </div>
            </li>
          ))}
        </Pictures>
      )}
      <input ref={adding} {...chooser(true)} />
      <input ref={replacing} {...chooser(false)} />
      <div className={value.length > 0 ? "mt-2 min-w-0" : "min-w-0"}>
        <Button
          id={`${id}-add`}
          type="button"
          variant="outline"
          onClick={() => adding.current?.click()}
        >
          <Plus aria-hidden />
          Add {one}
        </Button>
        {problems.length > 0 && (
          <div role="alert" className="break-words">
            {problems.map((problem, index) => (
              <FieldError key={index}>{problem}</FieldError>
            ))}
          </div>
        )}
      </div>
    </FieldGroup>
  );
}
