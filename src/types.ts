export interface AccordionOptions {
  collapsible: boolean;
  selector: {
    content: string;
    item: string;
    trigger: string;
  };
}

export type Binding = {
  animation: {
    cancel: (() => void) | null;
  };
  content: HTMLElement;
  item: HTMLElement;
  trigger: HTMLElement;
};
