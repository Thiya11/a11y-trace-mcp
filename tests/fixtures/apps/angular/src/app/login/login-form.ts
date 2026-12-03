import { Component, ChangeDetectionStrategy } from '@angular/core';

@Component({
  selector: 'app-login-form',
  changeDetection: ChangeDetectionStrategy.Eager,
  templateUrl: './login-form.html',
})
export class LoginForm {
  protected readonly links = [
    { label: 'Terms', icon: 'terms.png' },
    { label: 'Privacy', icon: 'privacy.png' },
  ];
}
