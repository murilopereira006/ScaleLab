import type { Meta, StoryObj } from "@storybook/react-vite";
import { Button } from "./Button";
import { Popover } from "./Popover";

function ProjectMenu() {
  return (
    <div style={{ minHeight: "14rem" }}>
      <Popover label="Online store" icon="chevron-down">
        {(close) => (
          <>
            <Button variant="ghost" icon="plus" onClick={close}>
              New project
            </Button>
            <Button variant="ghost" onClick={close}>
              Import
            </Button>
            <Button variant="ghost" onClick={close}>
              Export
            </Button>
          </>
        )}
      </Popover>
    </div>
  );
}

const meta = {
  title: "Primitives/Popover",
  component: ProjectMenu,
} satisfies Meta<typeof ProjectMenu>;

export default meta;

export const Menu: StoryObj<typeof meta> = {};
