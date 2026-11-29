using System.Net;
using System.Text.Json;
using LivestockLink.Core.Exceptions;
using Microsoft.EntityFrameworkCore;
using Npgsql;

namespace LivestockLink.Web.Middleware;

public class ExceptionHandlingMiddleware
{
    private readonly RequestDelegate _next;
    private readonly ILogger<ExceptionHandlingMiddleware> _logger;

    public ExceptionHandlingMiddleware(RequestDelegate next, ILogger<ExceptionHandlingMiddleware> logger)
    {
        _next = next;
        _logger = logger;
    }

    public async Task InvokeAsync(HttpContext context)
    {
        try
        {
            await _next(context);
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "An unhandled exception occurred during request processing: {Path}", context.Request.Path);
            await HandleExceptionAsync(context, ex);
        }
    }

    private static Task HandleExceptionAsync(HttpContext context, Exception exception)
    {
        context.Response.ContentType = "application/json";

        // Check for PostgreSQL unique constraint violation (SQLSTATE 23505) before the
        // generic DbUpdateException branch so we return 409 instead of 500.
        // We do NOT expose the constraint name or column details to the client.
        if (IsPostgresUniqueViolation(exception, out var uniqueConflictMessage))
        {
            context.Response.StatusCode = (int)HttpStatusCode.Conflict;
            return context.Response.WriteAsync(JsonSerializer.Serialize(new
            {
                status = (int)HttpStatusCode.Conflict,
                error = uniqueConflictMessage
            }));
        }

        var (statusCode, message) = exception switch
        {
            ConcurrencyConflictException => (HttpStatusCode.Conflict, exception.Message),
            DbUpdateConcurrencyException => (HttpStatusCode.Conflict, "A concurrency conflict occurred. The resource was modified by another operation. Please refresh and try again."),
            ArgumentException or ArgumentOutOfRangeException => (HttpStatusCode.BadRequest, exception.Message),
            KeyNotFoundException => (HttpStatusCode.NotFound, exception.Message),
            UnauthorizedAccessException => (HttpStatusCode.Forbidden, exception.Message),
            InvalidOperationException => (HttpStatusCode.BadRequest, exception.Message),
            _ => (HttpStatusCode.InternalServerError, "An unexpected server error occurred. Please try again.")
        };

        context.Response.StatusCode = (int)statusCode;

        var response = new
        {
            status = (int)statusCode,
            error = message
        };

        return context.Response.WriteAsync(JsonSerializer.Serialize(response));
    }

    /// <summary>
    /// Returns true when the exception chain contains a PostgreSQL unique constraint
    /// violation (SQLSTATE 23505). The constraint name and column details are intentionally
    /// NOT included in the returned message to avoid leaking schema information to clients.
    /// </summary>
    private static bool IsPostgresUniqueViolation(Exception exception, out string clientMessage)
    {
        clientMessage = string.Empty;

        var inner = exception;
        while (inner != null)
        {
            if (inner is PostgresException pgEx && pgEx.SqlState == "23505")
            {
                // Map well-known constraint violations to user-friendly messages.
                // Fall back to a generic message for any unrecognised constraint.
                clientMessage = pgEx.ConstraintName switch
                {
                    var c when c != null && c.Contains("OrderNumber", StringComparison.OrdinalIgnoreCase)
                        => "An order with this order number already exists. Please retry your request.",
                    var c when c != null && c.Contains("Email", StringComparison.OrdinalIgnoreCase)
                        => "An account with this email address already exists.",
                    _ => "A duplicate record conflict occurred. Please check your input and try again."
                };
                return true;
            }
            inner = inner.InnerException;
        }

        return false;
    }
}
