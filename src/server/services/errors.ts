type ServiceErrorCode = "unauthorized" | "forbidden" | "not_found" | "invalid" | "conflict" | "busy";

class ServiceError extends Error {
  code: ServiceErrorCode;

  constructor(code: ServiceErrorCode, message: string) {
    super(message);
    this.name = "ServiceError";
    this.code = code;
  }
}

export { ServiceError };
export type { ServiceErrorCode };
