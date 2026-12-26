# Web runtime

Build from the repository root with `docker build -f ops/web/Dockerfile .`.
Only pass the public settings used by the browser as build arguments. Use
the image command and verify the application health route on the service port.
The final stage checks PDF reconstruction, image processing and a writable
Next cache using the unprivileged account. Keep the package records and
copyright files with the copied Ghostscript libraries for release scans.

A minimal Debian install did not create a system font cache. Generate it in
the build stage so the runtime can use the packaged fonts without a writable
system directory.

An empty cache copied into an existing directory kept its original owner.
Assign the cache directory to the runtime user before copying the build and
check writability from the final image. The application files stay root-owned.

Copy the colour profiles provided by libgs-common. A missing symlink target
let the interpreter start but prevented PDF output. The build reconstructs
a generated PDF with the application's device flags to catch this failure.

Check a normal page as well as health. A test container with no Supabase
settings served health but failed page rendering. Repeat with the isolated
test configuration and verify real sign-in separately after deployment.
