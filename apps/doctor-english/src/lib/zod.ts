import { z } from "zod"

// Zod speeds itself up with eval, which the content security policy refuses. It decides when a
// schema is made, so every schema takes `z` from here.
z.config({ jitless: true })

export { z }
