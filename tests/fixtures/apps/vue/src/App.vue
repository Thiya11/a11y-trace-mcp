<template>
  <header class="site-header">
    <img class="brand-logo" src="/logo.png" />
    <nav>
      <a id="help-link" href="#help">Help</a>
    </nav>
  </header>
  <main>
    <h1>Sign in</h1>
    <LoginForm />
  </main>
</template>

<script setup>
import LoginForm from './components/LoginForm.vue';
</script>
