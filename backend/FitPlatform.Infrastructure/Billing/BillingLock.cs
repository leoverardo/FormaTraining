using System.Collections.Concurrent;
using FitPlatform.Infrastructure.Data;
using Microsoft.EntityFrameworkCore;

namespace FitPlatform.Infrastructure.Billing;

public interface IBillingLock
{
    /// <summary>Adquire travas exclusivas (na ordem dada) até o Dispose.</summary>
    Task<IAsyncDisposable> AcquireAsync(IReadOnlyList<string> keys, CancellationToken cancellationToken = default);
}

/// <summary>
/// SQL Server: sp_getapplock com dono "Session" na conexão do DbContext (sem transação longa
/// durante a chamada HTTP ao gateway). Outros providers (testes InMemory): semáforo em processo.
/// Defesa extra: índice único filtrado IX_TrainerSubscriptions_TrainerId_Pending.
/// </summary>
public class BillingLock : IBillingLock
{
    private static readonly ConcurrentDictionary<string, SemaphoreSlim> LocalLocks = new();
    private readonly AppDbContext _db;

    public BillingLock(AppDbContext db) => _db = db;

    public async Task<IAsyncDisposable> AcquireAsync(IReadOnlyList<string> keys, CancellationToken cancellationToken = default)
    {
        if (_db.Database.IsRelational())
        {
            await _db.Database.OpenConnectionAsync(cancellationToken);
            var acquired = new List<string>();
            try
            {
                foreach (var key in keys)
                {
                    await _db.Database.ExecuteSqlRawAsync(
                        """
                        DECLARE @result int;
                        EXEC @result = sp_getapplock @Resource = {0}, @LockMode = 'Exclusive', @LockOwner = 'Session', @LockTimeout = 15000;
                        IF @result < 0 THROW 51000, 'Não foi possível obter a trava de checkout.', 1;
                        """,
                        new object[] { key }, cancellationToken);
                    acquired.Add(key);
                }
            }
            catch
            {
                await ReleaseSqlAsync(acquired);
                throw;
            }
            return new Releaser(() => ReleaseSqlAsync(acquired));
        }

        var semaphores = new List<SemaphoreSlim>();
        try
        {
            foreach (var key in keys)
            {
                var semaphore = LocalLocks.GetOrAdd(key, _ => new SemaphoreSlim(1, 1));
                if (!await semaphore.WaitAsync(TimeSpan.FromSeconds(15), cancellationToken))
                    throw new TimeoutException("Não foi possível obter a trava de checkout.");
                semaphores.Add(semaphore);
            }
        }
        catch
        {
            foreach (var s in semaphores) s.Release();
            throw;
        }
        return new Releaser(() =>
        {
            for (var i = semaphores.Count - 1; i >= 0; i--) semaphores[i].Release();
            return Task.CompletedTask;
        });
    }

    private async Task ReleaseSqlAsync(List<string> keys)
    {
        try
        {
            for (var i = keys.Count - 1; i >= 0; i--)
                await _db.Database.ExecuteSqlRawAsync("EXEC sp_releaseapplock @Resource = {0}, @LockOwner = 'Session';", keys[i]);
        }
        finally
        {
            await _db.Database.CloseConnectionAsync();
        }
    }

    private sealed class Releaser : IAsyncDisposable
    {
        private readonly Func<Task> _release;
        private int _disposed;
        public Releaser(Func<Task> release) => _release = release;
        public async ValueTask DisposeAsync()
        {
            if (Interlocked.Exchange(ref _disposed, 1) == 0) await _release();
        }
    }
}
