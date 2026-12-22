import { Component } from "@angular/core";

/** Greets the current visitor. */
@Component({
  selector: "app-greeting",
  template: `<p>Hello, {{ name }}!</p>`,
  styles: `
    p {
      color: teal;
    }
  `,
})
export class Greeting {
  readonly name = "Ada";
}
