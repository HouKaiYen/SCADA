namespace Scada.Server.Modules.Accounts.Roles;

/// <summary>角色在某子系統被授權的動作（含該子系統之後新增的設備與頁面）。</summary>
internal sealed record RoleSubsystemGrant(string RoleId, string SubsystemId, string Action);

/// <summary>角色對單一設備的例外：有此列時，該設備的排程與控制動作改依 <see cref="RoleEquipmentExceptionAction"/>。</summary>
internal sealed record RoleEquipmentException(string RoleId, Guid EquipmentId);

/// <summary>設備例外允許的動作；沒有任何列代表該設備的排程與控制全部排除。</summary>
internal sealed record RoleEquipmentExceptionAction(string RoleId, Guid EquipmentId, string Action);

/// <summary>角色的全案場開關權限，不屬於任何子系統。</summary>
internal sealed record RoleSwitch(string RoleId, string Switch);
