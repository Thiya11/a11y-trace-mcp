import { Component } from '@angular/core';

@Component({
  selector: 'app-login-form',
  templateUrl: './login-form.html',
})
export class LoginForm {
  protected readonly links = [
    { label: 'Terms', icon: 'terms.png' },
    { label: 'Privacy', icon: 'privacy.png' },
  ];
}
