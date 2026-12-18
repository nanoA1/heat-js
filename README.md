# Heat

Universal Rust Web and Mobile Runtime powered by Oxc compilation, instant ESM Hot Module Replacement, the Blade Express-style router, and the Turbo datacenter deployment bridge.

## Usage Example

```js
import { createBlade } from "@nanoa1/heat/blade";
import { startHeatServer } from "@nanoa1/heat/server";

const app = createBlade();

app.get("/api/hello", (req, res) => {
  res.json({ message: "Hello from Heat + Blade!" });
});

startHeatServer(4000);
```

## License

Licensed under the [MIT License](./LICENSE).