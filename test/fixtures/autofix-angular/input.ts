import { Component } from "@angular/core";

/** Greets the current visitor. */
@Component({
  selector: "app-greeting",
  template: `<p><!-- delete embedded -->Hello, {{ name }}!</p>`,
  styles: `
    /* delete embedded */
    p {
      color: teal;
    }
  `,
})
export class Greeting {
  // delete
  readonly name = "Ada";
}
