import { Component, ChangeDetectionStrategy } from '@angular/core';
import { LoginForm } from './login/login-form';

// Inline template on purpose: map_to_source must add the template's line offset in this file.
@Component({
  selector: 'app-root',
  imports: [LoginForm],
  changeDetection: ChangeDetectionStrategy.Eager,
  template: `
    <header class="site-header">
      <img class="brand-logo" src="logo.png" />
      <nav>
        <a id="help-link" href="#help">Help</a>
      </nav>
    </header>
    <main>
      <h1>Sign in</h1>
      <app-login-form />
    </main>
  `,
})
export class App {}
