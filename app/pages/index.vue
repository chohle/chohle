<script setup lang="ts">
// The start page. The company's finances are not a member's to see, so a
// member gets their own work instead.
const { user } = useUserSession()
</script>

<template>
  <DashboardWork v-if="user?.role === 'member'" />
  <DashboardFinance v-else />
</template>
