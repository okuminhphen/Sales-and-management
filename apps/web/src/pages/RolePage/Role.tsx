import { apiErrorMessage } from "../../utils/apiMessage";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Button, Card, Col, Container, Form, Modal, Row, Table } from "react-bootstrap";
import { FaEdit, FaPlus, FaTrash, FaUsers, FaUserShield } from "react-icons/fa";
import { toast } from "react-toastify";
import {
  createRole,
  deleteRole,
  getAllPermissions,
  getAllRoles,
  updateRole,
} from "../../services/roleService";
import type { PermissionDto, RoleDto } from "../../types/role";
import "./Role.scss";

const SYSTEM_ROLE_CODES = new Set([
  "CUSTOMER",
  "SALES_STAFF",
  "INVENTORY_STAFF",
  "CUSTOMER_SUPPORT",
  "BRANCH_MANAGER",
  "SUPER_ADMIN",
  "STORE_OWNER",
]);

interface RoleFormState {
  code: string;
  name: string;
  description: string;
  permissionCodes: string[];
}

const emptyForm = (): RoleFormState => ({ code: "", name: "", description: "", permissionCodes: [] });

const Role = () => {
  const [roles, setRoles] = useState<RoleDto[]>([]);
  const [permissions, setPermissions] = useState<PermissionDto[]>([]);
  const [showAddModal, setShowAddModal] = useState(false);
  const [showEditModal, setShowEditModal] = useState(false);
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [selectedRole, setSelectedRole] = useState<RoleDto | null>(null);
  const [formData, setFormData] = useState<RoleFormState>(emptyForm);
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);

  const fetchDirectory = async () => {
    try {
      const [roleResponse, permissionResponse] = await Promise.all([getAllRoles(), getAllPermissions()]);
      if (Number(roleResponse.data.EC) !== 0 || Number(permissionResponse.data.EC) !== 0) {
        throw new Error("Invalid role directory response");
      }
      setRoles(roleResponse.data.DT);
      setPermissions(permissionResponse.data.DT);
    } catch (error) {
      toast.error(apiErrorMessage(error, "Không thể tải danh sách vai trò và quyền."));
    }
  };

  useEffect(() => {
    void fetchDirectory();
  }, []);

  const handleShowAdd = () => {
    setSelectedRole(null);
    setFormData(emptyForm());
    setShowAddModal(true);
  };

  const handleShowEdit = (role: RoleDto) => {
    if (SYSTEM_ROLE_CODES.has(role.code)) return;
    setSelectedRole(role);
    setFormData({
      code: role.code,
      name: role.name,
      description: role.description ?? "",
      permissionCodes: [...role.permissionCodes],
    });
    setShowEditModal(true);
  };

  const handleShowDelete = (role: RoleDto) => {
    if (SYSTEM_ROLE_CODES.has(role.code)) return;
    setSelectedRole(role);
    setShowDeleteModal(true);
  };

  const closeEditor = () => {
    setShowAddModal(false);
    setShowEditModal(false);
    setSelectedRole(null);
    setFormData(emptyForm());
  };

  const togglePermission = (code: string) => {
    setFormData((current) => ({
      ...current,
      permissionCodes: current.permissionCodes.includes(code)
        ? current.permissionCodes.filter((permissionCode) => permissionCode !== code)
        : [...current.permissionCodes, code],
    }));
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (savingRef.current) return;
    const name = formData.name.trim();
    const code = formData.code.trim().toUpperCase();
    if (!name || !/^[A-Z][A-Z0-9_]{2,99}$/.test(code)) {
      toast.error("Mã vai trò phải dùng chữ in hoa, số hoặc dấu gạch dưới.");
      return;
    }
    if (formData.permissionCodes.length === 0) {
      toast.error("Vai trò phải có ít nhất một quyền.");
      return;
    }

    const command = {
      name,
      description: formData.description.trim() || null,
      permissionCodes: formData.permissionCodes,
    };
    savingRef.current = true;
    try {
      setSaving(true);
      if (selectedRole) await updateRole(selectedRole.id, command);
      else await createRole({ code, ...command });
      await fetchDirectory();
      const wasEditing = selectedRole !== null;
      closeEditor();
      toast.success(wasEditing ? "Đã cập nhật vai trò." : "Đã tạo vai trò.");
    } catch (error) {
      toast.error(apiErrorMessage(error, "Không thể lưu vai trò."));
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!selectedRole || savingRef.current) return;
    savingRef.current = true;
    try {
      setSaving(true);
      await deleteRole(selectedRole.id);
      setShowDeleteModal(false);
      setSelectedRole(null);
      await fetchDirectory();
      toast.success("Đã xóa vai trò.");
    } catch (error) {
      toast.error(apiErrorMessage(error, "Không thể xóa vai trò."));
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  const renderRoleFields = (editing: boolean) => (
    <>
      <Row>
        <Col md={6}>
          <Form.Group className="mb-3">
            <Form.Label>Mã vai trò</Form.Label>
            <Form.Control
              value={formData.code}
              onChange={(event) => setFormData({
                ...formData,
                code: event.target.value.toUpperCase().replace(/[^A-Z0-9_]/g, ""),
              })}
              disabled={editing}
              placeholder="WAREHOUSE_AUDITOR"
              maxLength={100}
              required
            />
          </Form.Group>
        </Col>
        <Col md={6}>
          <Form.Group className="mb-3">
            <Form.Label>Tên vai trò</Form.Label>
            <Form.Control
              value={formData.name}
              onChange={(event) => setFormData({ ...formData, name: event.target.value })}
              maxLength={150}
              required
            />
          </Form.Group>
        </Col>
      </Row>
      <Form.Group className="mb-3">
        <Form.Label>Mô tả</Form.Label>
        <Form.Control
          value={formData.description}
          onChange={(event) => setFormData({ ...formData, description: event.target.value })}
          maxLength={500}
        />
      </Form.Group>
      <Form.Group>
        <Form.Label>Quyền hạn</Form.Label>
        <div className="border rounded p-3" style={{ maxHeight: 280, overflowY: "auto" }}>
          {permissions.map((permission) => (
            <Form.Check
              key={permission.code}
              id={`${editing ? "edit" : "create"}-${permission.code}`}
              className="mb-2"
              checked={formData.permissionCodes.includes(permission.code)}
              onChange={() => togglePermission(permission.code)}
              label={permission.description
                ? `${permission.code} — ${permission.description}`
                : permission.code}
            />
          ))}
        </div>
      </Form.Group>
    </>
  );

  return (
    <div className="role-page">
      <Container>
        <div className="page-header">
          <div className="header-content">
            <div className="header-icon"><FaUserShield /></div>
            <div><h2>Quản lý Vai trò</h2><p>Quản lý các vai trò và quyền hạn trong hệ thống</p></div>
          </div>
          <Button className="btn-add" onClick={handleShowAdd}><FaPlus className="me-2" />Thêm Vai trò</Button>
        </div>

        <div className="role-stats">
          <div className="stat-card"><div className="stat-icon"><FaUsers /></div><div className="stat-info"><h4>{roles.length}</h4><p>Tổng vai trò</p></div></div>
          <div className="stat-card"><div className="stat-icon"><FaUserShield /></div><div className="stat-info"><h4>{roles.filter((role) => !SYSTEM_ROLE_CODES.has(role.code)).length}</h4><p>Vai trò tùy chỉnh</p></div></div>
        </div>

        <Card className="role-table-card">
          <Card.Body>
            <div className="table-responsive">
              <Table hover className="role-table">
                <thead><tr><th>Mã</th><th>Tên vai trò</th><th>Mô tả</th><th>Quyền</th><th>Thao tác</th></tr></thead>
                <tbody>
                  {roles.length > 0 ? roles.map((role) => {
                    const isSystem = SYSTEM_ROLE_CODES.has(role.code);
                    return (
                      <tr key={role.id}>
                        <td><code>{role.code}</code></td>
                        <td className="role-name"><div className="role-info"><FaUserShield className="role-icon" /><span>{role.name}</span></div></td>
                        <td className="role-desc">{role.description || "—"}</td>
                        <td>{role.permissionCodes.length}</td>
                        <td>
                          <div className="action-buttons">
                            <Button variant="outline-primary" size="sm" disabled={isSystem} aria-label={`Sửa vai trò ${role.name}`} onClick={() => handleShowEdit(role)} title={isSystem ? "Vai trò hệ thống không thể chỉnh sửa" : "Chỉnh sửa vai trò"}><FaEdit /></Button>
                            <Button variant="outline-danger" size="sm" disabled={isSystem} aria-label={`Xóa vai trò ${role.name}`} onClick={() => handleShowDelete(role)} title={isSystem ? "Vai trò hệ thống không thể xóa" : "Xóa vai trò"}><FaTrash /></Button>
                          </div>
                        </td>
                      </tr>
                    );
                  }) : (
                    <tr><td colSpan={5} className="text-center py-4"><div className="empty-state"><FaUserShield size={48} className="text-muted mb-3" /><h5>Chưa có vai trò nào</h5></div></td></tr>
                  )}
                </tbody>
              </Table>
            </div>
          </Card.Body>
        </Card>

        <Modal show={showAddModal} onHide={closeEditor} size="lg">
          <Form onSubmit={handleSubmit}>
            <Modal.Header closeButton><Modal.Title>Thêm vai trò mới</Modal.Title></Modal.Header>
            <Modal.Body>{renderRoleFields(false)}</Modal.Body>
            <Modal.Footer><Button variant="secondary" onClick={closeEditor}>Hủy</Button><Button type="submit" disabled={saving}>{saving ? "Đang lưu..." : "Tạo mới"}</Button></Modal.Footer>
          </Form>
        </Modal>

        <Modal show={showEditModal} onHide={closeEditor} size="lg">
          <Form onSubmit={handleSubmit}>
            <Modal.Header closeButton><Modal.Title>Chỉnh sửa vai trò</Modal.Title></Modal.Header>
            <Modal.Body>{renderRoleFields(true)}</Modal.Body>
            <Modal.Footer><Button variant="secondary" onClick={closeEditor}>Hủy</Button><Button type="submit" disabled={saving}>{saving ? "Đang lưu..." : "Cập nhật"}</Button></Modal.Footer>
          </Form>
        </Modal>

        <Modal show={showDeleteModal} onHide={() => setShowDeleteModal(false)} centered>
          <Modal.Header closeButton><Modal.Title>Xác nhận xóa</Modal.Title></Modal.Header>
          <Modal.Body>Bạn có chắc chắn muốn xóa vai trò <strong>{selectedRole?.name}</strong> không?</Modal.Body>
          <Modal.Footer><Button variant="secondary" onClick={() => setShowDeleteModal(false)}>Hủy</Button><Button variant="danger" onClick={handleDelete} disabled={saving}>{saving ? "Đang xóa..." : "Xóa"}</Button></Modal.Footer>
        </Modal>
      </Container>
    </div>
  );
};

export default Role;
