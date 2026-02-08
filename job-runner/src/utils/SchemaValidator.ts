/**
 * Schema validation utilities for job input data
 *
 * @packageDocumentation
 */

import type { ValidationSchema, ValidationResult, ValidationIssue } from '../types.js';

/**
 * Validate data against a schema
 */
export function validateSchema(schema: ValidationSchema, data: unknown): ValidationResult {
  try {
    // Try safeParse first (Zod, Yup, etc.)
    if (schema.safeParse) {
      const result = schema.safeParse(data);

      if (result.success === false) {
        // Extract validation issues from error
        const issues = extractValidationIssues(result.error);
        return {
          valid: false,
          issues,
        };
      }

      return {
        valid: true,
      };
    }

    // Fallback to parse
    try {
      schema.parse(data);
      return {
        valid: true,
      };
    } catch (error) {
      const issues = extractValidationIssues(error);
      return {
        valid: false,
        issues,
      };
    }
  } catch (error) {
    return {
      valid: false,
      issues: [
        {
          message: error instanceof Error ? error.message : 'Unknown validation error',
          code: 'VALIDATION_ERROR',
        },
      ],
    };
  }
}

/**
 * Extract validation issues from various error formats
 */
function extractValidationIssues(error: unknown): ValidationIssue[] {
  // Zod error format
  if (error && typeof error === 'object' && 'issues' in error) {
    const issues = (error as any).issues;
    if (Array.isArray(issues)) {
      return issues.map((issue: any) => ({
        path: issue.path?.join('.') || issue.path,
        message: issue.message,
        code: issue.code,
      }));
    }
  }

  // Yup error format
  if (error && typeof error === 'object' && 'inner' in error) {
    const inner = (error as any).inner;
    if (Array.isArray(inner)) {
      return inner.map((issue: any) => ({
        path: issue.path,
        message: issue.message,
        code: issue.type,
      }));
    }
  }

  // Generic error
  if (error instanceof Error) {
    return [
      {
        message: error.message,
        code: 'VALIDATION_ERROR',
      },
    ];
  }

  return [
    {
      message: String(error),
      code: 'VALIDATION_ERROR',
    },
  ];
}

/**
 * Create a validation schema wrapper for custom validators
 */
export function createValidationSchema(
  validator: (data: unknown) => ValidationResult
): ValidationSchema {
  return {
    parse(data: unknown) {
      const result = validator(data);
      if (!result.valid) {
        const error = new Error(
          `Validation failed: ${result.issues?.map((i) => i.message).join(', ')}`
        );
        (error as any).issues = result.issues;
        throw error;
      }
      return data;
    },
    safeParse(data: unknown) {
      const result = validator(data);
      return {
        success: result.valid,
        data: result.valid ? data : undefined,
        error: result.valid ? undefined : result.issues,
      };
    },
  };
}
