#!/bin/bash


npm run tauri build

chmod a+x ./src-tauri/target/release/influxadmin

./src-tauri/target/release/influxadmin
