export default defineAppConfig({
  ui: {
    // Editorial mono palette: Nuxt UI primary is just neutral so switches,
    // focus rings, etc. follow the same ink tone as the rest of the app.
    colors: {
      primary: 'neutral',
      neutral: 'zinc'
    },
    // The arrow of a dropdown turns while its list is open.
    select: {
      slots: {
        trailingIcon: 'transition-transform duration-200 group-data-[state=open]:rotate-180'
      }
    },
    selectMenu: {
      slots: {
        trailingIcon: 'transition-transform duration-200 group-data-[state=open]:rotate-180'
      }
    },
    inputMenu: {
      slots: {
        trailingIcon: 'transition-transform duration-200 group-data-[state=open]:rotate-180'
      }
    }
  }
})
