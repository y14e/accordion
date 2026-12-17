export interface AccordionOptions {
  collapsible: boolean;
  selector: {
    content: string;
    item: string;
    trigger: string;
  };
}

export type Binding = {
  content: HTMLElement;
  item: HTMLElement;
  trigger: HTMLElement;
};
