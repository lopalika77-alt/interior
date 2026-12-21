import { defineRailway, project, service, volume } from "railway/iac";

export default defineRailway(() => {
  const interiorWebVolume = volume("interior-web-volume", { alerts: { usage: { "100": {}, "80": {}, "95": {} } }, allowOnlineResize: true, region: "ams", sizeMB: 500 });
  const interiorWeb = service("interior-web", {
    build: { buildEnvironment: "V3", builder: "RAILPACK" },
    start: "npm start",
    healthcheck: "/api/health",
    healthcheckTimeout: 300,
    deploy: { sleepApplication: true },
    replicas: { "ams": 1 },
    volumeMounts: { "/data": interiorWebVolume },
  });

  return project("interior", {
    id: "009d7d7e-6481-400f-a5e2-99617c4c62b1",
    variables: { managed: false },
    resources: [interiorWeb, interiorWebVolume],
  });
});
