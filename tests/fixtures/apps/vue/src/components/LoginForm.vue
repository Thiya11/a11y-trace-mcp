<script setup>
// Script block first on purpose: line numbers must count from the top of the .vue file.
const links = [
  { label: 'Terms', icon: '/terms.png' },
  { label: 'Privacy', icon: '/privacy.png' },
];
</script>

<template>
  <form class="login-form">
    <input id="username" type="text" placeholder="Username" />
    <input type="password" name="password" />
    <p class="hint">At least 8 characters</p>
    <button class="icon-btn" type="button">
      <svg width="16" height="16" aria-hidden="true"></svg>
    </button>
    <button type="submit" class="primary">Sign in</button>
  </form>
  <ul class="footer-links">
    <li v-for="link in links" :key="link.label">
      <img class="link-icon" :src="link.icon" />
      <span>{{ link.label }}</span>
    </li>
  </ul>
</template>
