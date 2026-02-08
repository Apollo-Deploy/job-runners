// src/decorators/JobHandler.ts
function JobHandler() {
  return function(_target, _propertyKey, descriptor) {
    descriptor.value.__isJobHandler = true;
    return descriptor;
  };
}
function isJobHandler(fn) {
  return typeof fn === "function" && fn.__isJobHandler === true;
}

export { JobHandler, isJobHandler };
//# sourceMappingURL=JobHandler.js.map
//# sourceMappingURL=JobHandler.js.map